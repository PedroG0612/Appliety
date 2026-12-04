import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query'
import { Bookmark, Briefcase, ClipboardList, ImagePlus, Lightbulb, Plus, ShieldCheck, Users, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import { PostCard } from '@/components/feed/PostCard'
import { ApplyModal, jobMeta } from '@/components/jobs/JobComponents'
import { MatchScore } from '@/components/match/Match'
import { Alert, Avatar, Badge, Button, ButtonLink, Checkbox, EmptyState, ErrorState, Skeleton } from '@/components/ui'
import { useToast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { VERIFICATION_STATUS } from '@/lib/options'
import { LINKEDIN_KEY, useLinkedInStatus, useMyCandidateProfile } from '@/lib/hooks'
import type { CursorPage, JobListItem, Me, Post } from '@/types'

// -- left column ----------------------------------------------------------------------

function ProfileCard({ user }: { user: Me }) {
  const isCandidate = user.role === 'CANDIDATE'
  const profile = useMyCandidateProfile(isCandidate)
  const stats = useQuery({
    queryKey: ['recruiter', 'stats'],
    queryFn: () => api.get<{ jobs: Record<string, number>; applications_total: number; recommended_candidates: number }>('/recruiter/stats/'),
    enabled: user.role === 'COMPANY',
  })
  const apps = useQuery({
    queryKey: ['applications', 'count'],
    queryFn: () => api.get<{ count: number }>('/applications/', { page_size: 1 }),
    enabled: isCandidate,
  })
  const link = isCandidate ? `/perfil/${user.profile_id}` : user.role === 'COMPANY' ? `/empresas/${user.profile_id}` : '/admin'
  const cover = isCandidate ? profile.data?.cover_url : null
  return (
    <section className="card overflow-hidden">
      <div className="h-16 bg-gradient-to-r from-brand to-[#4f86ff]" style={cover ? { backgroundImage: `url(${cover})`, backgroundSize: 'cover', backgroundPosition: 'center' } : undefined} />
      <div className="-mt-9 flex flex-col items-center px-4 pb-4 text-center">
        <Link to={link}><Avatar src={user.avatar_url} name={user.display_name} size={72} square={user.role === 'COMPANY'} className="border-[3px] border-white" /></Link>
        <Link to={link} className="mt-2 font-semibold text-ink hover:text-brand hover:underline">{user.display_name}</Link>
        <p className="mt-0.5 text-[13px] text-muted">{user.headline || (isCandidate ? 'Adicione um título profissional' : 'Empresa')}</p>
        {user.role === 'COMPANY' && user.verification_status && (
          <Badge tone={VERIFICATION_STATUS[user.verification_status].tone} className="mt-2">{VERIFICATION_STATUS[user.verification_status].label}</Badge>
        )}
      </div>
      {isCandidate && (
        <div className="border-t border-line px-4 py-3 text-[13px]">
          <Stat label="Conexões" value={profile.data?.connections_count} to="/conexoes" />
          <Stat label="Candidaturas" value={apps.data?.count} to="/candidaturas" />
          {profile.data && profile.data.completeness.percent < 100 && (
            <Link to={link} className="mt-2 block rounded-[10px] bg-brand-50 px-3 py-2 text-left">
              <span className="font-semibold text-brand">Perfil {profile.data.completeness.percent}% completo</span>
              <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-brand-100"><span className="block h-full bg-brand" style={{ width: `${profile.data.completeness.percent}%` }} /></span>
              <span className="mt-1 block text-muted">Perfis completos recebem recomendações mais precisas.</span>
            </Link>
          )}
        </div>
      )}
      {user.role === 'COMPANY' && stats.data && (
        <div className="border-t border-line px-4 py-3 text-[13px]">
          <Stat label="Vagas publicadas" value={stats.data.jobs.PUBLICADA} to="/recrutamento" />
          <Stat label="Candidaturas recebidas" value={stats.data.applications_total} to="/recrutamento" />
          <Stat label="Candidatos recomendados" value={stats.data.recommended_candidates} to="/recrutamento" />
        </div>
      )}
      <nav className="border-t border-line p-2 text-sm" aria-label="Atalhos">
        {isCandidate && <Shortcut to="/vagas/salvas" icon={Bookmark} label="Vagas salvas" />}
        {isCandidate && <Shortcut to="/candidaturas" icon={ClipboardList} label="Minhas candidaturas" />}
        {isCandidate && <Shortcut to="/conexoes" icon={Users} label="Minha rede" />}
        {user.role === 'COMPANY' && <Shortcut to="/recrutamento/vagas/nova" icon={Plus} label="Publicar vaga" />}
        {user.role === 'COMPANY' && <Shortcut to="/recrutamento" icon={Briefcase} label="Painel de recrutamento" />}
        {user.role === 'COMPANY' && <Shortcut to="/empresa/verificacao" icon={ShieldCheck} label="Verificação da empresa" />}
      </nav>
    </section>
  )
}

function Stat({ label, value, to }: { label: string; value?: number; to: string }) {
  return (
    <Link to={to} className="flex items-center justify-between rounded-md px-1 py-1 hover:bg-canvas">
      <span className="text-muted">{label}</span>
      <span className="font-semibold text-brand">{value ?? '–'}</span>
    </Link>
  )
}

function Shortcut({ to, icon: Icon, label }: { to: string; icon: typeof Bookmark; label: string }) {
  return (
    <Link to={to} className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-ink-soft hover:bg-brand-50 hover:text-brand">
      <Icon className="size-4" /> {label}
    </Link>
  )
}

// -- composer ---------------------------------------------------------------------------
function Composer({ user }: { user: Me }) {
  const [text, setText] = useState('')
  const [image, setImage] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [shareLinkedIn, setShareLinkedIn] = useState(false)
  const linkedin = useLinkedInStatus()
  const canShareLinkedIn = Boolean(linkedin.data?.connected && !linkedin.data.expired)
  const fileRef = useRef<HTMLInputElement>(null)
  const qc = useQueryClient()
  const toast = useToast()
  useEffect(() => {
    if (!image) return setPreview(null)
    const url = URL.createObjectURL(image)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [image])
  const publish = useMutation({
    mutationFn: () => {
      const form = new FormData()
      form.append('content', text)
      if (image) form.append('image', image)
      if (shareLinkedIn && canShareLinkedIn) form.append('share_linkedin', 'true')
      return api.post<Post>('/posts/', form)
    },
    onSuccess: (post) => {
      qc.setQueryData<InfiniteData<CursorPage<Post>>>(['feed', 'all'], (data) =>
        data && { ...data, pages: data.pages.map((p, i) => (i === 0 ? { ...p, results: [post, ...p.results] } : p)) })
      setText('')
      setImage(null)
      setShareLinkedIn(false)
      const shared = post.linkedin
      if (!shared) toast.show('Publicação criada.')
      else if (shared.status === 'shared') toast.show('Publicado no Appliety e no LinkedIn.')
      else {
        toast.show(`Publicação criada no Appliety. ${shared.detail}`, 'error')
        if (shared.status !== 'failed') qc.invalidateQueries({ queryKey: LINKEDIN_KEY })
      }
    },
    onError: (e) => toast.show((e as Error).message, 'error'),
  })
  const disabled = !user.email_verified
  return (
    <section className="card p-4">
      <div className="flex gap-3">
        <Avatar src={user.avatar_url} name={user.display_name} size={44} square={user.role === 'COMPANY'} />
        <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={3000} rows={text ? 4 : 2} disabled={disabled}
          placeholder={disabled ? 'Confirme seu e-mail para publicar.' : 'Compartilhe uma conquista, um aprendizado ou uma oportunidade…'}
          aria-label="Nova publicação"
          className="min-h-[52px] flex-1 resize-none rounded-[14px] border border-line px-4 py-3 text-[15px] focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15 disabled:bg-canvas" />
      </div>
      {preview && (
        <div className="relative mt-3 ml-14">
          <img src={preview} alt="Pré-visualização" className="max-h-72 rounded-[12px] border border-line object-contain" />
          <button type="button" onClick={() => setImage(null)} aria-label="Remover imagem" className="absolute right-2 top-2 rounded-full bg-[#050b18]/70 p-1 text-white"><X className="size-4" /></button>
        </div>
      )}
      {canShareLinkedIn && (
        <div className="mt-3 pl-14">
          <Checkbox label="Também publicar no LinkedIn" checked={shareLinkedIn} disabled={disabled}
            onChange={(e) => setShareLinkedIn(e.target.checked)}
            description={shareLinkedIn && image ? 'Apenas o texto é publicado no LinkedIn; a imagem fica só no Appliety.' : undefined} />
        </div>
      )}
      {linkedin.data?.available && !canShareLinkedIn && (
        <p className="mt-2 pl-14 text-[13px] text-muted">
          <Link to="/configuracoes" className="text-brand hover:underline">
            {linkedin.data.connected ? 'Reconecte seu LinkedIn' : 'Conecte seu LinkedIn'}
          </Link> para publicar lá também.
        </p>
      )}
      <div className="mt-3 flex items-center justify-between pl-14">
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => setImage(e.target.files?.[0] ?? null)} />
        <Button variant="ghost" size="sm" disabled={disabled} onClick={() => fileRef.current?.click()} icon={<ImagePlus className="size-4" />}>Imagem</Button>
        <Button pill size="sm" loading={publish.isPending} disabled={disabled || !text.trim()} onClick={() => publish.mutate()}>Publicar</Button>
      </div>
    </section>
  )
}

// -- right column -------------------------------------------------------------------------
function RecommendedJobs() {
  const [applying, setApplying] = useState<JobListItem | null>(null)
  const recs = useQuery({
    queryKey: ['recommendations', 'jobs', 5],
    queryFn: () => api.get<{ results: JobListItem[]; updating: boolean }>('/recommendations/jobs/', { limit: 5 }),
    refetchInterval: (q) => (q.state.data?.updating ? 8000 : false),
  })
  return (
    <section className="card p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-bold text-ink">Vagas recomendadas</h2>
        <Link to="/vagas?sort=match" className="text-[13px] font-semibold text-brand hover:underline">Ver todas</Link>
      </div>
      {recs.isPending && <div className="space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-20" />)}</div>}
      {recs.isError && <ErrorState onRetry={() => recs.refetch()} />}
      {recs.data?.updating && <p className="mb-2 text-xs text-muted">Atualizando recomendações com base no seu perfil…</p>}
      {recs.data?.results.length === 0 && (
        <p className="text-sm text-muted">Nenhuma recomendação ainda. Complete habilidades, experiências e preferências no seu perfil.</p>
      )}
      <ul className="flex flex-col gap-3">
        {recs.data?.results.map((job) => (
          <li key={job.id} className="rounded-[14px] border border-line p-3">
            <div className="flex gap-3">
              <Avatar src={job.company.logo_url} name={job.company.name} size={40} square />
              <div className="min-w-0 flex-1">
                <Link to={`/vagas?vaga=${job.id}`} className="line-clamp-2 text-sm font-semibold leading-snug text-ink hover:text-brand">{job.title}</Link>
                <p className="truncate text-xs text-ink-soft">{job.company.name}</p>
                <p className="truncate text-xs text-muted">{jobMeta(job)}</p>
              </div>
              {job.match && <MatchScore score={job.match.score} size={42} label={false} />}
            </div>
            {job.match?.summary && <p className="mt-2 line-clamp-3 text-xs leading-5 text-muted">{job.match.summary}</p>}
            <div className="mt-2.5 flex gap-2">
              <ButtonLink to={`/vagas?vaga=${job.id}`} size="sm" variant="outline" pill className="flex-1">Detalhes</ButtonLink>
              <Button size="sm" pill className="flex-1" onClick={() => setApplying(job)}>Candidatar-se</Button>
            </div>
          </li>
        ))}
      </ul>
      {applying && <ApplyModal job={applying} open onClose={() => setApplying(null)} />}
    </section>
  )
}

function CompanyRecruitingCard() {
  const jobs = useQuery({
    queryKey: ['recruiter', 'jobs', 'PUBLICADA'],
    queryFn: () => api.get<{ id: number; title: string; applications_count: number; new_applications_count: number }[]>('/recruiter/jobs/', { status: 'PUBLICADA' }),
  })
  return (
    <section className="card p-4">
      <h2 className="mb-3 font-bold text-ink">Candidatos compatíveis</h2>
      {jobs.isPending && <Skeleton className="h-24" />}
      {jobs.data?.length === 0 && (
        <EmptyState title="Nenhuma vaga publicada" description="Publique uma vaga para receber recomendações de candidatos."
          action={<ButtonLink to="/recrutamento/vagas/nova" size="sm">Publicar vaga</ButtonLink>} />
      )}
      <ul className="flex flex-col gap-2">
        {jobs.data?.slice(0, 5).map((j) => (
          <li key={j.id}>
            <Link to={`/recrutamento/vagas/${j.id}/recomendados`} className="block rounded-[12px] border border-line px-3 py-2.5 hover:border-brand-200 hover:bg-brand-50">
              <p className="truncate text-sm font-semibold text-ink">{j.title}</p>
              <p className="text-xs text-muted">{j.applications_count} candidatura(s){j.new_applications_count > 0 && ` · ${j.new_applications_count} nova(s)`} · ver recomendados</p>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

function MatchingInfoCard() {
  const info = useQuery({
    queryKey: ['matching', 'info'],
    queryFn: () => api.get<{ dimensions: { key: string; label: string; weight: number }[] }>('/matching/info/'),
    staleTime: 10 * 60_000,
  })
  return (
    <section className="card p-4">
      <h2 className="flex items-center gap-2 font-bold text-ink"><Lightbulb className="size-4 text-brand" /> Como funciona o matching</h2>
      <p className="mt-1.5 text-[13px] leading-5 text-muted">
        A compatibilidade combina estes critérios. Informações ausentes não contam como incompatibilidade e a decisão final é sempre humana.
      </p>
      <ul className="mt-3 flex flex-col gap-1.5 text-[13px]">
        {info.data?.dimensions.map((d) => (
          <li key={d.key} className="flex items-center gap-2">
            <span className="w-28 shrink-0 truncate text-ink-soft sm:w-32" title={d.label}>{d.label}</span>
            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-brand-100"><span className="block h-full bg-brand" style={{ width: `${d.weight * 100 / 0.3}%`, maxWidth: '100%' }} /></span>
            <span className="w-9 text-right font-semibold text-ink">{Math.round(d.weight * 100)}%</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

// -- page -----------------------------------------------------------------------------------
export default function FeedPage() {
  const { user } = useAuth()
  const feed = useInfiniteQuery({
    queryKey: ['feed', 'all'],
    queryFn: ({ pageParam }) => api.get<CursorPage<Post>>(pageParam ?? '/feed/'),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next,
  })
  const sentinel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = sentinel.current
    if (!el) return
    const io = new IntersectionObserver((e) => {
      if (e[0].isIntersecting && feed.hasNextPage && !feed.isFetchingNextPage) void feed.fetchNextPage()
    }, { rootMargin: '400px' })
    io.observe(el)
    return () => io.disconnect()
  }, [feed])
  if (!user) return null
  const posts = feed.data?.pages.flatMap((p) => p.results) ?? []
  return (
    <div className="grid gap-5 lg:grid-cols-[225px_minmax(0,1fr)_300px] xl:grid-cols-[240px_minmax(0,1fr)_320px]">
      <aside className="flex flex-col gap-4 lg:sticky lg:top-[84px] lg:self-start"><ProfileCard user={user} /></aside>
      <div className="flex min-w-0 flex-col gap-4">
        {user.role === 'COMPANY' && user.verification_status && !['APROVADA'].includes(user.verification_status) && (
          <Alert tone="warning" title="Verificação em andamento" action={<ButtonLink to="/empresa/verificacao" size="sm" variant="outline">Ver status</ButtonLink>}>
            O selo de empresa verificada aparece após a análise da equipe Appliety.
          </Alert>
        )}
        <Composer user={user} />
        {feed.isPending && [1, 2, 3].map((i) => <Skeleton key={i} className="h-48 rounded-[18px]" />)}
        {feed.isError && <div className="card"><ErrorState onRetry={() => feed.refetch()} /></div>}
        {!feed.isPending && posts.length === 0 && !feed.isError && (
          <div className="card"><EmptyState title="Ainda não há publicações" description="Seja a primeira pessoa a compartilhar algo com a comunidade." /></div>
        )}
        {posts.map((post) => <PostCard key={post.id} post={post} />)}
        <div ref={sentinel} />
        {feed.isFetchingNextPage && <Skeleton className="h-40 rounded-[18px]" />}
        {!feed.hasNextPage && posts.length > 0 && <p className="py-4 text-center text-sm text-muted">Você chegou ao fim das publicações.</p>}
      </div>
      <aside className="flex flex-col gap-4 lg:sticky lg:top-[84px] lg:self-start">
        {user.role === 'CANDIDATE' && <RecommendedJobs />}
        {user.role === 'COMPANY' && <CompanyRecruitingCard />}
        <MatchingInfoCard />
      </aside>
    </div>
  )
}
