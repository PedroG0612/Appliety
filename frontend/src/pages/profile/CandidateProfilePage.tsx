import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import {
  Award, Briefcase, Camera, FileText, GraduationCap, Languages, Lock, MessageSquare, Pencil, Plus, Settings2, Sparkles, Trash2, Upload, UserCheck, UserPlus,
} from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ME_KEY, useAuth } from '@/auth/AuthContext'
import { PostCard } from '@/components/feed/PostCard'
import { ReportButton } from '@/components/moderation/ReportButton'
import { CvButton } from '@/components/profile/CvButton'
import { Alert, Avatar, Badge, Button, Card, EmptyState, ErrorState, Skeleton, Tabs, Tag } from '@/components/ui'
import { useToast } from '@/components/ui/toast'
import { api, ApiError } from '@/lib/api'
import { formatDate, formatMonth, location } from '@/lib/format'
import { MY_PROFILE_KEY } from '@/lib/hooks'
import { CATEGORIES, EMPLOYMENT_TYPES, labelOf, VISIBILITY, WORK_ARRANGEMENTS } from '@/lib/options'
import type { CandidateOwn, CandidatePublic, Certification, CursorPage, Education, Experience, Language, Post } from '@/types'
import {
  CertificationEditor, EducationEditor, ExperienceEditor, IntroEditor, LanguageEditor, PreferencesEditor, PrivacyEditor, SkillsEditor,
} from './editors'

type Editor =
  | { type: 'intro' | 'skills' | 'preferences' | 'privacy' }
  | { type: 'experience'; item: Experience | null }
  | { type: 'education'; item: Education | null }
  | { type: 'certification'; item: Certification | null }
  | { type: 'language'; item: Language | null }

function SectionCard({ title, icon, onAdd, onEdit, children, empty }: {
  title: string
  icon: ReactNode
  onAdd?: () => void
  onEdit?: () => void
  children?: ReactNode
  empty?: boolean
}) {
  return (
    <Card className="p-5 sm:p-6">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-bold text-ink"><span className="text-brand">{icon}</span>{title}</h2>
        <div className="flex gap-1">
          {onAdd && <button type="button" onClick={onAdd} aria-label={`Adicionar em ${title}`} className="rounded-full p-2 text-ink-soft hover:bg-brand-50 hover:text-brand"><Plus className="size-5" /></button>}
          {onEdit && <button type="button" onClick={onEdit} aria-label={`Editar ${title}`} className="rounded-full p-2 text-ink-soft hover:bg-brand-50 hover:text-brand"><Pencil className="size-[18px]" /></button>}
        </div>
      </div>
      {empty ? <p className="text-sm text-muted">Nada adicionado ainda.</p> : children}
    </Card>
  )
}

function ImageUpload({ kind, onUploaded, children, className }: { kind: 'avatar' | 'cover'; onUploaded: (p: CandidateOwn) => void; children: ReactNode; className?: string }) {
  const input = useRef<HTMLInputElement>(null)
  const toast = useToast()
  const upload = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData()
      form.append('file', file)
      return api.post<CandidateOwn>(`/profiles/me/image/${kind}/`, form)
    },
    onSuccess: (p) => { onUploaded(p); toast.show(kind === 'avatar' ? 'Foto atualizada.' : 'Capa atualizada.') },
    onError: (e) => toast.show((e as Error).message, 'error'),
  })
  return (
    <>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) upload.mutate(f); e.target.value = '' }} />
      <button type="button" className={className} onClick={() => input.current?.click()} disabled={upload.isPending}
        aria-label={kind === 'avatar' ? 'Alterar foto de perfil' : 'Alterar imagem de capa'}>
        {upload.isPending ? <span className="text-xs font-semibold">Enviando…</span> : children}
      </button>
    </>
  )
}

function ConnectionActions({ profile }: { profile: CandidatePublic }) {
  const { user } = useAuth()
  const qc = useQueryClient()
  const toast = useToast()
  const navigate = useNavigate()
  const isCandidate = user?.role === 'CANDIDATE'
  const status = useQuery({
    queryKey: ['connection-status', profile.user_id],
    queryFn: () => api.get<{ status: string; direction?: string; id: number | null }>(`/connections/status/${profile.user_id}/`),
    enabled: isCandidate,
  })
  const canMessage = useQuery({
    queryKey: ['can-message', profile.user_id],
    queryFn: () => api.get<{ allowed: boolean; reason: string; conversation_id: number | null }>(`/conversations/can-message/${profile.user_id}/`),
    enabled: !!user && user.role !== 'ADMIN',
  })
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['connection-status', profile.user_id] })
    void qc.invalidateQueries({ queryKey: ['can-message', profile.user_id] })
    void qc.invalidateQueries({ queryKey: ['connections'] })
  }
  const connect = useMutation({
    mutationFn: () => api.post('/connections/request/', { user_id: profile.user_id }),
    onSuccess: () => { toast.show('Pedido de conexão enviado.'); refresh() },
    onError: (e) => toast.show((e as Error).message, 'error'),
  })
  const act = useMutation({
    mutationFn: (action: string) => api.post(`/connections/${status.data?.id}/${action}/`),
    onSuccess: refresh,
    onError: (e) => toast.show((e as Error).message, 'error'),
  })
  const message = useMutation({
    mutationFn: () => api.post<{ id: number }>('/conversations/', { user_id: profile.user_id }),
    onSuccess: (c) => navigate(`/mensagens/${c.id}`),
    onError: (e) => toast.show((e as Error).message, 'error'),
  })
  const s = status.data
  return (
    <div className="flex flex-wrap gap-2">
      {isCandidate && s?.status === 'none' && <Button pill icon={<UserPlus className="size-4" />} loading={connect.isPending} onClick={() => connect.mutate()}>Conectar</Button>}
      {isCandidate && s?.status === 'PENDENTE' && s.direction === 'outgoing' && (
        <Button pill variant="outline" loading={act.isPending} onClick={() => act.mutate('cancel')}>Cancelar pedido</Button>
      )}
      {isCandidate && s?.status === 'PENDENTE' && s.direction === 'incoming' && (
        <>
          <Button pill loading={act.isPending} onClick={() => act.mutate('accept')}>Aceitar conexão</Button>
          <Button pill variant="outline" onClick={() => act.mutate('reject')}>Recusar</Button>
        </>
      )}
      {isCandidate && s?.status === 'ACEITA' && (
        <Button pill variant="outline" icon={<UserCheck className="size-4" />} onClick={() => window.confirm('Remover esta conexão?') && act.mutate('remove')}>Conectado</Button>
      )}
      {canMessage.data?.allowed && (
        <Button pill variant={isCandidate && s?.status !== 'ACEITA' ? 'outline' : 'primary'} icon={<MessageSquare className="size-4" />}
          loading={message.isPending} onClick={() => message.mutate()}>Mensagem</Button>
      )}
      {profile.can_view_cv && <CvButton profileId={profile.id} />}
      <ReportButton targetType="USER" targetId={profile.user_id} label={<span className="text-sm font-semibold">Denunciar</span>}
        className="inline-flex h-10 items-center rounded-full px-4 text-ink-soft hover:bg-brand-50 hover:text-danger" />
    </div>
  )
}

function CvCard({ profile, onChanged }: { profile: CandidateOwn; onChanged: (p: CandidateOwn) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const toast = useToast()
  const upload = useMutation({
    mutationFn: (file: File) => { const f = new FormData(); f.append('file', file); return api.post<CandidateOwn>('/profiles/me/cv/', f) },
    onSuccess: (p) => { onChanged(p); toast.show('Currículo enviado.') },
    onError: (e) => toast.show((e as Error).message, 'error'),
  })
  const remove = useMutation({
    mutationFn: () => api.delete<CandidateOwn>('/profiles/me/cv/'),
    onSuccess: (p) => { onChanged(p); toast.show('Currículo removido.') },
  })
  return (
    <SectionCard title="Currículo" icon={<FileText className="size-5" />}>
      <input ref={input} type="file" accept="application/pdf" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload.mutate(f); e.target.value = '' }} />
      {profile.cv_filename ? (
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-2.5 rounded-[12px] border border-line px-3 py-2.5">
            <FileText className="size-5 shrink-0 text-brand" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink">{profile.cv_filename}</p>
              <p className="text-xs text-muted">Enviado em {formatDate(profile.cv_uploaded_at)} · privado</p>
            </div>
          </div>
          <CvButton profileId={profile.id} label="Abrir" />
          <Button variant="outline" pill loading={upload.isPending} onClick={() => input.current?.click()} icon={<Upload className="size-4" />}>Substituir</Button>
          <Button variant="ghost" pill loading={remove.isPending} onClick={() => window.confirm('Remover currículo?') && remove.mutate()} icon={<Trash2 className="size-4" />}>Remover</Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted">Envie seu currículo em PDF. Ele fica privado e só é compartilhado com empresas às quais você se candidatar.</p>
          <Button pill loading={upload.isPending} onClick={() => input.current?.click()} icon={<Upload className="size-4" />}>Enviar PDF</Button>
        </div>
      )}
    </SectionCard>
  )
}

function UserPosts({ userId }: { userId: number }) {
  const posts = useInfiniteQuery({
    queryKey: ['feed', 'author', userId],
    queryFn: ({ pageParam }) => api.get<CursorPage<Post>>(pageParam ?? '/feed/', pageParam ? undefined : { author: userId }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next,
  })
  const list = posts.data?.pages.flatMap((p) => p.results) ?? []
  if (posts.isPending) return <Skeleton className="h-40 rounded-[18px]" />
  if (list.length === 0) return <Card><EmptyState title="Nenhuma publicação ainda" /></Card>
  return (
    <div className="flex flex-col gap-4">
      {list.map((p) => <PostCard key={p.id} post={p} />)}
      {posts.hasNextPage && <Button variant="outline" loading={posts.isFetchingNextPage} onClick={() => posts.fetchNextPage()}>Carregar mais</Button>}
    </div>
  )
}

export default function CandidateProfilePage() {
  const id = Number(useParams().id)
  const [params] = useSearchParams()
  const { user } = useAuth()
  const qc = useQueryClient()
  const isOwn = user?.role === 'CANDIDATE' && user.profile_id === id
  const [editor, setEditor] = useState<Editor | null>(null)
  const [tab, setTab] = useState<'perfil' | 'publicacoes'>('perfil')

  // Own profile and other profiles use separate, id-keyed cache entries, so navigating
  // between profiles never shows data from the previous one.
  const query = useQuery({
    queryKey: isOwn ? MY_PROFILE_KEY : ['profile', id],
    queryFn: () => api.get<CandidatePublic | CandidateOwn>(isOwn ? '/profiles/me/' : `/profiles/${id}/`),
    enabled: Number.isFinite(id),
  })
  const onSaved = (p: CandidateOwn) => {
    qc.setQueryData(MY_PROFILE_KEY, p)
    void qc.invalidateQueries({ queryKey: ME_KEY })
  }

  if (query.isPending) {
    return <div className="mx-auto max-w-4xl space-y-4"><Skeleton className="h-72 rounded-[18px]" /><Skeleton className="h-40 rounded-[18px]" /></div>
  }
  if (query.isError) {
    const err = query.error
    const isPrivate = err instanceof ApiError && err.status === 403
    return (
      <Card className="mx-auto max-w-2xl">
        {isPrivate ? <EmptyState icon={<Lock className="size-6" />} title="Perfil privado" description={err.message} />
          : <ErrorState message={err instanceof ApiError && err.status === 404 ? 'Perfil não encontrado.' : undefined} onRetry={() => query.refetch()} />}
      </Card>
    )
  }
  const profile = query.data
  const own = isOwn ? (profile as CandidateOwn) : null

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      {params.get('bemvindo') && own && (
        <Alert tone="success" title="Conta criada! 🎉">
          Complete seu perfil — habilidades, experiências e preferências — para receber recomendações de vagas mais precisas.
        </Alert>
      )}
      {/* Header: cover is a fixed-height block; the avatar sits in normal flow below it with a negative margin,
          so the picture and the cover can never overlap other content incorrectly. */}
      <Card className="overflow-hidden">
        <div className="relative h-36 bg-gradient-to-r from-brand to-[#4f86ff] sm:h-48">
          {profile.cover_url && <img src={profile.cover_url} alt="" className="absolute inset-0 size-full object-cover" />}
          {own && (
            <ImageUpload kind="cover" onUploaded={onSaved} className="absolute right-3 top-3 flex items-center gap-1.5 rounded-full bg-surface/90 px-3 py-1.5 text-[13px] font-semibold text-ink shadow hover:bg-surface">
              <Camera className="size-4" /> Capa
            </ImageUpload>
          )}
        </div>
        <div className="px-5 pb-5 sm:px-7">
          <div className="relative -mt-12 flex items-end justify-between gap-3 sm:-mt-16">
            <div className="relative">
              <Avatar src={profile.avatar_url} name={profile.full_name} size={128} className="border-4 border-white bg-surface max-sm:!size-24" />
              {own && (
                <ImageUpload kind="avatar" onUploaded={onSaved} className="absolute bottom-1 right-1 rounded-full border border-line bg-surface p-2 text-ink shadow hover:text-brand">
                  <Camera className="size-4" />
                </ImageUpload>
              )}
            </div>
            {own && <Button variant="outline" pill size="sm" icon={<Pencil className="size-4" />} onClick={() => setEditor({ type: 'intro' })}>Editar</Button>}
          </div>
          <div className="mt-3">
            <h1 className="text-2xl font-bold text-ink">{profile.full_name}</h1>
            <p className="mt-0.5 text-[15px] text-ink-soft">{profile.headline || (own ? 'Adicione um título profissional' : '')}</p>
            <p className="mt-1 text-sm text-muted">
              {[location(profile.city, profile.state), `${profile.connections_count} conexõe${profile.connections_count === 1 ? '' : 's'}`].filter(Boolean).join(' · ')}
            </p>
          </div>
          {!own && user && <div className="mt-4"><ConnectionActions profile={profile} /></div>}
          {own && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Badge tone="info">Visível para: {labelOf(VISIBILITY, own.visibility).toLowerCase()}</Badge>
              <Badge tone={own.open_to_recommendations ? 'success' : 'muted'}>{own.open_to_recommendations ? 'Aberto a recomendações para empresas' : 'Oculto das recomendações'}</Badge>
              <Button size="sm" variant="ghost" icon={<Settings2 className="size-4" />} onClick={() => setEditor({ type: 'privacy' })}>Privacidade</Button>
            </div>
          )}
        </div>
      </Card>

      {own && own.completeness.percent < 100 && (
        <Card className="p-5">
          <p className="font-semibold text-ink">Seu perfil está {own.completeness.percent}% completo</p>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-brand-100"><div className="h-full bg-brand" style={{ width: `${own.completeness.percent}%` }} /></div>
          <p className="mt-2 text-sm text-muted">Falta: {own.completeness.missing.join(', ')}.</p>
        </Card>
      )}

      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'perfil', label: 'Perfil' }, { value: 'publicacoes', label: 'Publicações' }]} />

      {tab === 'publicacoes' ? <UserPosts userId={profile.user_id} /> : (
        <>
          <SectionCard title="Sobre" icon={<Sparkles className="size-5" />} onEdit={own ? () => setEditor({ type: 'intro' }) : undefined} empty={!profile.about}>
            <p className="whitespace-pre-line text-[15px] leading-7 text-ink-soft">{profile.about}</p>
          </SectionCard>

          {own && (
            <SectionCard title="Objetivos e preferências" icon={<Settings2 className="size-5" />} onEdit={() => setEditor({ type: 'preferences' })}>
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <Pref label="Interesses" value={own.professional_interests} />
                <Pref label="Objetivos" value={own.career_goals} />
                <Pref label="Áreas" value={own.preferred_categories.map((c) => labelOf(CATEGORIES, c)).join(', ')} />
                <Pref label="Modelo de trabalho" value={own.preferred_work_arrangements.map((c) => labelOf(WORK_ARRANGEMENTS, c)).join(', ')} />
                <Pref label="Contratação" value={own.preferred_employment_types.map((c) => labelOf(EMPLOYMENT_TYPES, c)).join(', ')} />
                <Pref label="Localidades" value={[...own.preferred_locations, own.open_to_relocation ? 'aceita mudança' : ''].filter(Boolean).join(', ')} />
                <Pref label="Pretensão salarial" value={own.salary_expectation ? `R$ ${own.salary_expectation.toLocaleString('pt-BR')} (privado)` : ''} />
              </dl>
            </SectionCard>
          )}
          {!own && profile.professional_interests && (
            <SectionCard title="Interesses profissionais" icon={<Settings2 className="size-5" />}>
              <p className="text-[15px] text-ink-soft">{profile.professional_interests}</p>
            </SectionCard>
          )}

          <SectionCard title="Habilidades" icon={<Sparkles className="size-5" />} onEdit={own ? () => setEditor({ type: 'skills' }) : undefined} empty={!profile.skills.length}>
            <div className="flex flex-wrap gap-2">
              {profile.skills.map((s) => (
                <Tag key={s.id}>{s.name}{s.level && <span className="ml-1 font-normal opacity-70">· {s.level.toLowerCase()}</span>}</Tag>
              ))}
            </div>
          </SectionCard>

          <SectionCard title="Experiência" icon={<Briefcase className="size-5" />} onAdd={own ? () => setEditor({ type: 'experience', item: null }) : undefined} empty={!profile.experiences.length}>
            <ul className="flex flex-col divide-y divide-line">
              {profile.experiences.map((e) => (
                <li key={e.id} className="flex gap-3 py-3 first:pt-0 last:pb-0">
                  <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-brand-50 text-brand"><Briefcase className="size-5" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-ink">{e.title}</p>
                    <p className="text-sm text-ink-soft">{e.company_name}{e.employment_type && ` · ${labelOf(EMPLOYMENT_TYPES, e.employment_type)}`}</p>
                    <p className="text-[13px] text-muted">{formatMonth(e.start_date)} – {e.is_current ? 'atual' : formatMonth(e.end_date)}{e.location && ` · ${e.location}`}</p>
                    {e.description && <p className="mt-1.5 whitespace-pre-line text-sm leading-6 text-ink-soft">{e.description}</p>}
                  </div>
                  {own && <EditIcon onClick={() => setEditor({ type: 'experience', item: e })} />}
                </li>
              ))}
            </ul>
          </SectionCard>

          <SectionCard title="Formação" icon={<GraduationCap className="size-5" />} onAdd={own ? () => setEditor({ type: 'education', item: null }) : undefined} empty={!profile.educations.length}>
            <ul className="flex flex-col gap-3">
              {profile.educations.map((e) => (
                <li key={e.id} className="flex gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-ink">{e.institution}</p>
                    <p className="text-sm text-ink-soft">{e.level_label}{e.field_of_study && ` em ${e.field_of_study}`}</p>
                    <p className="text-[13px] text-muted">{[e.start_year, e.is_current ? 'em andamento' : e.end_year].filter(Boolean).join(' – ')}</p>
                  </div>
                  {own && <EditIcon onClick={() => setEditor({ type: 'education', item: e })} />}
                </li>
              ))}
            </ul>
          </SectionCard>

          <div className="grid gap-4 md:grid-cols-2">
            <SectionCard title="Certificações" icon={<Award className="size-5" />} onAdd={own ? () => setEditor({ type: 'certification', item: null }) : undefined} empty={!profile.certifications.length}>
              <ul className="flex flex-col gap-2.5">
                {profile.certifications.map((c) => (
                  <li key={c.id} className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-ink">{c.credential_url ? <a href={c.credential_url} target="_blank" rel="noreferrer noopener" className="hover:underline">{c.name}</a> : c.name}</p>
                      <p className="text-[13px] text-muted">{[c.issuer, formatDate(c.issued_at)].filter(Boolean).join(' · ')}</p>
                    </div>
                    {own && <EditIcon onClick={() => setEditor({ type: 'certification', item: c })} />}
                  </li>
                ))}
              </ul>
            </SectionCard>
            <SectionCard title="Idiomas" icon={<Languages className="size-5" />} onAdd={own ? () => setEditor({ type: 'language', item: null }) : undefined} empty={!profile.languages.length}>
              <ul className="flex flex-col gap-2">
                {profile.languages.map((l) => (
                  <li key={l.id} className="flex items-center gap-2 text-sm">
                    <span className="flex-1 font-semibold text-ink">{l.name}</span>
                    <span className="text-muted">{l.proficiency_label}</span>
                    {own && <EditIcon onClick={() => setEditor({ type: 'language', item: l })} />}
                  </li>
                ))}
              </ul>
            </SectionCard>
          </div>

          {own && <CvCard profile={own} onChanged={onSaved} />}
          {own && <p className="text-center text-[13px] text-muted">Membro desde {formatDate(own.created_at)} · <Link to="/configuracoes" className="text-brand hover:underline">Configurações da conta</Link></p>}
        </>
      )}

      {own && editor?.type === 'intro' && <IntroEditor profile={own} open onClose={() => setEditor(null)} />}
      {own && editor?.type === 'skills' && <SkillsEditor profile={own} open onClose={() => setEditor(null)} />}
      {own && editor?.type === 'preferences' && <PreferencesEditor profile={own} open onClose={() => setEditor(null)} />}
      {own && editor?.type === 'privacy' && <PrivacyEditor profile={own} open onClose={() => setEditor(null)} />}
      {editor?.type === 'experience' && <ExperienceEditor item={editor.item} onClose={() => setEditor(null)} />}
      {editor?.type === 'education' && <EducationEditor item={editor.item} onClose={() => setEditor(null)} />}
      {editor?.type === 'certification' && <CertificationEditor item={editor.item} onClose={() => setEditor(null)} />}
      {editor?.type === 'language' && <LanguageEditor item={editor.item} onClose={() => setEditor(null)} />}
    </div>
  )
}

function Pref({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[13px] font-medium text-muted">{label}</dt>
      <dd className={clsx('mt-0.5', value ? 'text-ink' : 'text-subtle')}>{value || 'Não informado'}</dd>
    </div>
  )
}

function EditIcon({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label="Editar" className="h-fit rounded-full p-1.5 text-muted hover:bg-brand-50 hover:text-brand">
      <Pencil className="size-4" />
    </button>
  )
}
