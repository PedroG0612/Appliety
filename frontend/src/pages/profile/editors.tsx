import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { Alert, Button, Checkbox, ChipGroup, Input, Modal, Select, Textarea } from '@/components/ui'
import { useToast } from '@/components/ui/toast'
import { ME_KEY } from '@/auth/AuthContext'
import { api, ApiError } from '@/lib/api'
import { MY_PROFILE_KEY } from '@/lib/hooks'
import {
  BR_STATES, CATEGORIES, EDUCATION_LEVELS, EMPLOYMENT_TYPES, LANGUAGE_LEVELS, SKILL_LEVELS, VISIBILITY, WORK_ARRANGEMENTS,
} from '@/lib/options'
import type { CandidateOwn, Certification, Education, Experience, Language } from '@/types'

const errs = (e: unknown) => (e instanceof ApiError ? e.fieldErrors : {})

/** Writes the server's profile response into every cache that shows it. */
function useProfileSaved() {
  const qc = useQueryClient()
  return (profile: CandidateOwn) => {
    qc.setQueryData(MY_PROFILE_KEY, profile)
    qc.setQueryData(['profile', profile.id], profile)
    void qc.invalidateQueries({ queryKey: ME_KEY })
    void qc.invalidateQueries({ queryKey: ['recommendations'] })
  }
}

function useRefreshProfile() {
  const qc = useQueryClient()
  return () => {
    void qc.invalidateQueries({ queryKey: MY_PROFILE_KEY })
    void qc.invalidateQueries({ queryKey: ['profile'] })
    void qc.invalidateQueries({ queryKey: ['recommendations'] })
  }
}

// -- intro: name, headline, location, about ------------------------------------------------
export function IntroEditor({ profile, open, onClose }: { profile: CandidateOwn; open: boolean; onClose: () => void }) {
  const [form, setForm] = useState({ full_name: profile.full_name, headline: profile.headline, city: profile.city, state: profile.state, about: profile.about })
  const saved = useProfileSaved()
  const toast = useToast()
  const save = useMutation({
    mutationFn: () => api.patch<CandidateOwn>('/profiles/me/', form),
    onSuccess: (p) => { saved(p); toast.show('Perfil atualizado.'); onClose() },
  })
  const e = errs(save.error)
  return (
    <Modal open={open} onClose={onClose} title="Editar apresentação"
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Salvar</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        {save.error && !Object.keys(e).length && <Alert tone="danger">{(save.error as Error).message}</Alert>}
        <Input className="sm:col-span-2" label="Nome completo" value={form.full_name} onChange={(x) => setForm({ ...form, full_name: x.target.value })} error={e.full_name} required />
        <Input className="sm:col-span-2" label="Título profissional" placeholder="Ex.: Desenvolvedora front-end | React e TypeScript" maxLength={160}
          value={form.headline} onChange={(x) => setForm({ ...form, headline: x.target.value })} error={e.headline} />
        <Input label="Cidade" value={form.city} onChange={(x) => setForm({ ...form, city: x.target.value })} error={e.city} />
        <Select label="UF" options={BR_STATES.map((s) => ({ value: s, label: s }))} placeholder="Selecione" value={form.state}
          onChange={(x) => setForm({ ...form, state: x.target.value })} error={e.state} />
        <Textarea className="sm:col-span-2" label="Sobre" maxLength={3000} rows={6} value={form.about}
          onChange={(x) => setForm({ ...form, about: x.target.value })} error={e.about}
          hint="Resuma sua trajetória, o que você faz bem e o que procura." />
      </div>
    </Modal>
  )
}

// -- skills -------------------------------------------------------------------------------
export function SkillsEditor({ profile, open, onClose }: { profile: CandidateOwn; open: boolean; onClose: () => void }) {
  const [items, setItems] = useState(profile.skills.map((s) => ({ name: s.name, level: s.level, years: s.years })))
  const [name, setName] = useState('')
  const saved = useProfileSaved()
  const toast = useToast()
  const save = useMutation({
    mutationFn: () => api.put<CandidateOwn>('/profiles/me/skills/', { skills: items }),
    onSuccess: (p) => { saved(p); toast.show('Habilidades atualizadas.'); onClose() },
  })
  const add = () => {
    const n = name.trim()
    if (n && !items.some((i) => i.name.toLowerCase() === n.toLowerCase())) setItems([...items, { name: n, level: '', years: null }])
    setName('')
  }
  return (
    <Modal open={open} onClose={onClose} title="Habilidades" size="lg"
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Salvar</Button></>}>
      <div className="flex flex-col gap-4">
        {save.error && <Alert tone="danger">{(save.error as Error).message}</Alert>}
        <p className="text-sm text-muted">
          Use os nomes mais comuns (ex.: “React”, “Python”, “Power BI”). Variações como “ReactJS” ou “Node” são reconhecidas automaticamente;
          tecnologias diferentes, como Java e JavaScript, são tratadas como habilidades distintas.
        </p>
        <form className="flex gap-2" onSubmit={(ev) => { ev.preventDefault(); add() }}>
          <input value={name} onChange={(ev) => setName(ev.target.value)} maxLength={80} placeholder="Adicionar habilidade" aria-label="Nova habilidade"
            className="h-11 flex-1 rounded-[12px] border border-line px-3.5 text-[15px] focus:border-brand focus:outline-none" />
          <Button type="submit" icon={<Plus className="size-4" />} disabled={!name.trim() || items.length >= 50}>Adicionar</Button>
        </form>
        <ul className="flex flex-col divide-y divide-line rounded-[12px] border border-line">
          {items.length === 0 && <li className="p-4 text-sm text-muted">Nenhuma habilidade adicionada.</li>}
          {items.map((item, i) => (
            <li key={item.name} className="flex flex-wrap items-center gap-2 px-3 py-2.5">
              <span className="min-w-32 flex-1 font-medium text-ink">{item.name}</span>
              <select aria-label={`Nível em ${item.name}`} value={item.level} onChange={(ev) => setItems(items.map((x, j) => (j === i ? { ...x, level: ev.target.value } : x)))}
                className="h-9 rounded-lg border border-line px-2 text-sm">
                {SKILL_LEVELS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
              <input type="number" min={0} max={50} aria-label={`Anos de experiência em ${item.name}`} placeholder="Anos" value={item.years ?? ''}
                onChange={(ev) => setItems(items.map((x, j) => (j === i ? { ...x, years: ev.target.value === '' ? null : Number(ev.target.value) } : x)))}
                className="h-9 w-20 rounded-lg border border-line px-2 text-sm" />
              <button type="button" onClick={() => setItems(items.filter((_, j) => j !== i))} aria-label={`Remover ${item.name}`} className="rounded-full p-1.5 text-muted hover:bg-danger-50 hover:text-danger">
                <X className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Modal>
  )
}

// -- generic section CRUD -------------------------------------------------------------------
type SectionKind = 'experiences' | 'educations' | 'certifications' | 'languages'

function useSectionMutations(kind: SectionKind, onDone: () => void) {
  const refresh = useRefreshProfile()
  const toast = useToast()
  const save = useMutation({
    mutationFn: ({ id, data }: { id?: number; data: Record<string, unknown> }) =>
      id ? api.patch(`/profiles/me/${kind}/${id}/`, data) : api.post(`/profiles/me/${kind}/`, data),
    onSuccess: () => { refresh(); toast.show('Informações salvas.'); onDone() },
  })
  const remove = useMutation({
    mutationFn: (id: number) => api.delete(`/profiles/me/${kind}/${id}/`),
    onSuccess: () => { refresh(); toast.show('Item removido.'); onDone() },
    onError: (e) => toast.show((e as Error).message, 'error'),
  })
  return { save, remove }
}

function Footer({ onClose, onDelete, loading, deleting }: { onClose: () => void; onDelete?: () => void; loading: boolean; deleting?: boolean }) {
  return (
    <>
      {onDelete && <Button variant="ghost" className="mr-auto text-danger" loading={deleting} icon={<Trash2 className="size-4" />}
        onClick={() => window.confirm('Remover este item?') && onDelete()}>Remover</Button>}
      <Button variant="ghost" onClick={onClose}>Cancelar</Button>
      <Button type="submit" form="section-form" loading={loading}>Salvar</Button>
    </>
  )
}

export function ExperienceEditor({ item, onClose }: { item: Experience | null; onClose: () => void }) {
  const [f, setF] = useState({
    title: item?.title ?? '', company_name: item?.company_name ?? '', employment_type: (item?.employment_type ?? '') as string, location: item?.location ?? '',
    start_date: item?.start_date ?? '', end_date: item?.end_date ?? '', is_current: item?.is_current ?? false, description: item?.description ?? '',
  })
  const { save, remove } = useSectionMutations('experiences', onClose)
  const e = errs(save.error)
  return (
    <Modal open onClose={onClose} title={item ? 'Editar experiência' : 'Adicionar experiência'} size="lg"
      footer={<Footer onClose={onClose} loading={save.isPending} onDelete={item ? () => remove.mutate(item.id) : undefined} deleting={remove.isPending} />}>
      <form id="section-form" className="grid gap-4 sm:grid-cols-2" onSubmit={(ev) => { ev.preventDefault(); save.mutate({ id: item?.id, data: { ...f, end_date: f.is_current ? null : f.end_date || null } }) }}>
        {save.error && !Object.keys(e).length && <div className="sm:col-span-2"><Alert tone="danger">{(save.error as Error).message}</Alert></div>}
        <Input label="Cargo" value={f.title} onChange={(x) => setF({ ...f, title: x.target.value })} error={e.title} required />
        <Input label="Empresa" value={f.company_name} onChange={(x) => setF({ ...f, company_name: x.target.value })} error={e.company_name} required />
        <Select label="Tipo de contratação" options={EMPLOYMENT_TYPES} placeholder="Não informado" value={f.employment_type} onChange={(x) => setF({ ...f, employment_type: x.target.value })} />
        <Input label="Local" value={f.location} onChange={(x) => setF({ ...f, location: x.target.value })} placeholder="Ex.: São Paulo, SP ou Remoto" />
        <Input label="Início" type="date" value={f.start_date} onChange={(x) => setF({ ...f, start_date: x.target.value })} error={e.start_date} required />
        <Input label="Término" type="date" value={f.end_date ?? ''} disabled={f.is_current} onChange={(x) => setF({ ...f, end_date: x.target.value })} error={e.end_date} />
        <div className="sm:col-span-2"><Checkbox label="Trabalho atualmente aqui" checked={f.is_current} onChange={(x) => setF({ ...f, is_current: x.target.checked })} /></div>
        <Textarea className="sm:col-span-2" label="Atividades e responsabilidades" rows={5} maxLength={3000} value={f.description}
          onChange={(x) => setF({ ...f, description: x.target.value })}
          hint="Descreva o que você fazia: isso é usado para comparar suas atividades com as responsabilidades das vagas." />
      </form>
    </Modal>
  )
}

export function EducationEditor({ item, onClose }: { item: Education | null; onClose: () => void }) {
  const [f, setF] = useState({
    institution: item?.institution ?? '', level: item?.level ?? '', field_of_study: item?.field_of_study ?? '',
    start_year: item?.start_year ?? '', end_year: item?.end_year ?? '', is_current: item?.is_current ?? false,
  })
  const { save, remove } = useSectionMutations('educations', onClose)
  const e = errs(save.error)
  const year = (v: string | number) => (v === '' ? null : Number(v))
  return (
    <Modal open onClose={onClose} title={item ? 'Editar formação' : 'Adicionar formação'}
      footer={<Footer onClose={onClose} loading={save.isPending} onDelete={item ? () => remove.mutate(item.id) : undefined} deleting={remove.isPending} />}>
      <form id="section-form" className="grid gap-4 sm:grid-cols-2"
        onSubmit={(ev) => { ev.preventDefault(); save.mutate({ id: item?.id, data: { ...f, start_year: year(f.start_year), end_year: year(f.end_year) } }) }}>
        {save.error && !Object.keys(e).length && <div className="sm:col-span-2"><Alert tone="danger">{(save.error as Error).message}</Alert></div>}
        <Input className="sm:col-span-2" label="Instituição" value={f.institution} onChange={(x) => setF({ ...f, institution: x.target.value })} error={e.institution} required />
        <Select label="Nível" options={EDUCATION_LEVELS} placeholder="Selecione" value={f.level} onChange={(x) => setF({ ...f, level: x.target.value })} error={e.level} required />
        <Input label="Área / curso" value={f.field_of_study} onChange={(x) => setF({ ...f, field_of_study: x.target.value })} placeholder="Ex.: Análise e Desenvolvimento de Sistemas" />
        <Input label="Ano de início" type="number" min={1950} max={2100} value={f.start_year} onChange={(x) => setF({ ...f, start_year: x.target.value })} />
        <Input label="Ano de conclusão" type="number" min={1950} max={2100} value={f.end_year} onChange={(x) => setF({ ...f, end_year: x.target.value })} error={e.end_year} />
        <div className="sm:col-span-2"><Checkbox label="Cursando atualmente" checked={f.is_current} onChange={(x) => setF({ ...f, is_current: x.target.checked })} /></div>
      </form>
    </Modal>
  )
}

export function CertificationEditor({ item, onClose }: { item: Certification | null; onClose: () => void }) {
  const [f, setF] = useState({ name: item?.name ?? '', issuer: item?.issuer ?? '', issued_at: item?.issued_at ?? '', credential_url: item?.credential_url ?? '' })
  const { save, remove } = useSectionMutations('certifications', onClose)
  const e = errs(save.error)
  return (
    <Modal open onClose={onClose} title={item ? 'Editar certificação' : 'Adicionar certificação'}
      footer={<Footer onClose={onClose} loading={save.isPending} onDelete={item ? () => remove.mutate(item.id) : undefined} deleting={remove.isPending} />}>
      <form id="section-form" className="grid gap-4"
        onSubmit={(ev) => { ev.preventDefault(); save.mutate({ id: item?.id, data: { ...f, issued_at: f.issued_at || null } }) }}>
        <Input label="Nome" value={f.name} onChange={(x) => setF({ ...f, name: x.target.value })} error={e.name} required />
        <Input label="Emissor" value={f.issuer} onChange={(x) => setF({ ...f, issuer: x.target.value })} />
        <Input label="Data de emissão" type="date" value={f.issued_at} onChange={(x) => setF({ ...f, issued_at: x.target.value })} />
        <Input label="Link da credencial" type="url" value={f.credential_url} onChange={(x) => setF({ ...f, credential_url: x.target.value })} error={e.credential_url} />
      </form>
    </Modal>
  )
}

export function LanguageEditor({ item, onClose }: { item: Language | null; onClose: () => void }) {
  const [f, setF] = useState({ name: item?.name ?? '', proficiency: item?.proficiency ?? '' })
  const { save, remove } = useSectionMutations('languages', onClose)
  const e = errs(save.error)
  return (
    <Modal open onClose={onClose} title={item ? 'Editar idioma' : 'Adicionar idioma'} size="sm"
      footer={<Footer onClose={onClose} loading={save.isPending} onDelete={item ? () => remove.mutate(item.id) : undefined} deleting={remove.isPending} />}>
      <form id="section-form" className="grid gap-4" onSubmit={(ev) => { ev.preventDefault(); save.mutate({ id: item?.id, data: f }) }}>
        {save.error && !Object.keys(e).length && <Alert tone="danger">{(save.error as Error).message}</Alert>}
        <Input label="Idioma" value={f.name} onChange={(x) => setF({ ...f, name: x.target.value })} error={e.name} required />
        <Select label="Nível" options={LANGUAGE_LEVELS} placeholder="Selecione" value={f.proficiency} onChange={(x) => setF({ ...f, proficiency: x.target.value })} error={e.proficiency} required />
      </form>
    </Modal>
  )
}

// -- preferences and privacy ----------------------------------------------------------------
export function PreferencesEditor({ profile, open, onClose }: { profile: CandidateOwn; open: boolean; onClose: () => void }) {
  const [f, setF] = useState({
    professional_interests: profile.professional_interests, career_goals: profile.career_goals,
    preferred_categories: profile.preferred_categories, preferred_work_arrangements: profile.preferred_work_arrangements as string[],
    preferred_employment_types: profile.preferred_employment_types as string[], preferred_locations: profile.preferred_locations,
    salary_expectation: profile.salary_expectation ?? '', open_to_relocation: profile.open_to_relocation,
  })
  const [loc, setLoc] = useState('')
  const saved = useProfileSaved()
  const toast = useToast()
  const save = useMutation({
    mutationFn: () => api.patch<CandidateOwn>('/profiles/me/', { ...f, salary_expectation: f.salary_expectation === '' ? null : Number(f.salary_expectation) }),
    onSuccess: (p) => { saved(p); toast.show('Preferências salvas. As recomendações serão atualizadas.'); onClose() },
  })
  const e = errs(save.error)
  return (
    <Modal open={open} onClose={onClose} title="Objetivos e preferências" size="lg"
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Salvar</Button></>}>
      <div className="flex flex-col gap-5">
        {save.error && !Object.keys(e).length && <Alert tone="danger">{(save.error as Error).message}</Alert>}
        <Alert tone="info">Tudo aqui é opcional. Preferências não informadas nunca contam como incompatibilidade.</Alert>
        <Textarea label="Interesses profissionais" rows={3} maxLength={1000} value={f.professional_interests}
          onChange={(x) => setF({ ...f, professional_interests: x.target.value })} placeholder="Ex.: desenvolvimento web, acessibilidade, produtos educacionais" />
        <Textarea label="Objetivos de carreira" rows={3} maxLength={1000} value={f.career_goals}
          onChange={(x) => setF({ ...f, career_goals: x.target.value })} placeholder="Ex.: crescer como desenvolvedora full stack em uma empresa de tecnologia" />
        <ChipGroup label="Áreas de interesse" options={CATEGORIES} value={f.preferred_categories} onChange={(v) => setF({ ...f, preferred_categories: v })} />
        <ChipGroup label="Modelo de trabalho" options={WORK_ARRANGEMENTS} value={f.preferred_work_arrangements} onChange={(v) => setF({ ...f, preferred_work_arrangements: v })} />
        <ChipGroup label="Tipo de contratação" options={EMPLOYMENT_TYPES} value={f.preferred_employment_types} onChange={(v) => setF({ ...f, preferred_employment_types: v })} />
        <div>
          <p className="mb-1.5 text-sm font-medium text-ink">Localidades de interesse</p>
          <div className="flex flex-wrap gap-2">
            {f.preferred_locations.map((l) => (
              <span key={l} className="inline-flex items-center gap-1 rounded-full bg-brand-50 py-1 pl-3 pr-1.5 text-[13px] font-medium text-brand">
                {l}<button type="button" aria-label={`Remover ${l}`} onClick={() => setF({ ...f, preferred_locations: f.preferred_locations.filter((x) => x !== l) })}><X className="size-3.5" /></button>
              </span>
            ))}
          </div>
          <form className="mt-2 flex gap-2" onSubmit={(ev) => {
            ev.preventDefault()
            if (loc.trim() && !f.preferred_locations.includes(loc.trim())) setF({ ...f, preferred_locations: [...f.preferred_locations, loc.trim()] })
            setLoc('')
          }}>
            <input value={loc} onChange={(ev) => setLoc(ev.target.value)} placeholder="Cidade ou UF" aria-label="Adicionar localidade"
              className="h-10 flex-1 rounded-[12px] border border-line px-3 text-sm focus:border-brand focus:outline-none" />
            <Button type="submit" variant="outline" disabled={!loc.trim() || f.preferred_locations.length >= 10}>Adicionar</Button>
          </form>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Pretensão salarial mensal (R$)" type="number" min={0} value={f.salary_expectation}
            onChange={(x) => setF({ ...f, salary_expectation: x.target.value })} hint="Opcional e visível apenas para você." error={e.salary_expectation} />
          <div className="sm:pt-8"><Checkbox label="Tenho disponibilidade para mudança" checked={f.open_to_relocation} onChange={(x) => setF({ ...f, open_to_relocation: x.target.checked })} /></div>
        </div>
      </div>
    </Modal>
  )
}

export function PrivacyEditor({ profile, open, onClose }: { profile: CandidateOwn; open: boolean; onClose: () => void }) {
  const [f, setF] = useState({ visibility: profile.visibility as string, open_to_recommendations: profile.open_to_recommendations })
  const saved = useProfileSaved()
  const toast = useToast()
  const save = useMutation({
    mutationFn: () => api.patch<CandidateOwn>('/profiles/me/', f),
    onSuccess: (p) => { saved(p); toast.show('Privacidade atualizada.'); onClose() },
  })
  return (
    <Modal open={open} onClose={onClose} title="Privacidade do perfil"
      footer={<><Button variant="ghost" onClick={onClose}>Cancelar</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Salvar</Button></>}>
      <div className="flex flex-col gap-5">
        <Select label="Quem pode ver meu perfil" options={VISIBILITY} value={f.visibility} onChange={(x) => setF({ ...f, visibility: x.target.value })} />
        <Checkbox checked={f.open_to_recommendations} onChange={(x) => setF({ ...f, open_to_recommendations: x.target.checked })}
          label="Permitir que empresas me encontrem nas recomendações de candidatos"
          description="Empresas verão seu perfil profissional (não seu e-mail nem seu currículo) quando ele for compatível com uma vaga. Perfis privados nunca aparecem." />
        <p className="text-[13px] text-muted">Empresas para as quais você se candidata sempre podem ver seu perfil e currículo enviados na candidatura.</p>
      </div>
    </Modal>
  )
}
