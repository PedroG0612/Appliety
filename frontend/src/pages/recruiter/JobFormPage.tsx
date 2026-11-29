import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, X } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Alert, Button, Card, Checkbox, Input, Select, Skeleton, Textarea } from '@/components/ui'
import { useToast } from '@/components/ui/toast'
import { api, ApiError } from '@/lib/api'
import { BR_STATES, CATEGORIES, EDUCATION_LEVELS, EMPLOYMENT_TYPES, SENIORITIES, WORK_ARRANGEMENTS } from '@/lib/options'
import type { RecruiterJob } from '@/types'

const EMPTY = {
  title: '', description: '', responsibilities: '', category: '', seniority: '', employment_type: '', work_arrangement: '',
  city: '', state: '', salary_min: '', salary_max: '', min_years_experience: '', required_education_level: '', education_field: '',
  education_required: false, certifications_required: false,
}
type Form = typeof EMPTY
const num = (v: string) => (v === '' ? null : Number(v))

export default function JobFormPage() {
  const params = useParams()
  const id = params.id ? Number(params.id) : null
  const navigate = useNavigate()
  const qc = useQueryClient()
  const toast = useToast()
  const [f, setF] = useState<Form>(EMPTY)
  const [skills, setSkills] = useState<{ name: string; is_required: boolean }[]>([])
  const [certs, setCerts] = useState<string[]>([])
  const [skillName, setSkillName] = useState('')
  const [certName, setCertName] = useState('')
  const existing = useQuery({ queryKey: ['recruiter', 'job', id], queryFn: () => api.get<RecruiterJob>(`/recruiter/jobs/${id}/`), enabled: id !== null })

  useEffect(() => {
    const j = existing.data
    if (!j) return
    setF({
      title: j.title, description: j.description, responsibilities: j.responsibilities, category: j.category, seniority: j.seniority,
      employment_type: j.employment_type, work_arrangement: j.work_arrangement, city: j.city, state: j.state,
      salary_min: j.salary_min?.toString() ?? '', salary_max: j.salary_max?.toString() ?? '', min_years_experience: j.min_years_experience?.toString() ?? '',
      required_education_level: j.required_education_level, education_field: j.education_field, education_required: j.education_required,
      certifications_required: j.certifications_required,
    })
    setSkills(j.skills)
    setCerts(j.certifications)
  }, [existing.data])

  const save = useMutation({
    mutationFn: (publish: boolean) => {
      const body = {
        ...f, salary_min: num(f.salary_min), salary_max: num(f.salary_max), min_years_experience: num(f.min_years_experience),
        skills, certifications: certs, publish,
      }
      return id ? api.patch<RecruiterJob>(`/recruiter/jobs/${id}/`, body).then(async (j) => (publish && j.status === 'RASCUNHO' ? api.post<RecruiterJob>(`/recruiter/jobs/${id}/publish/`) : j))
        : api.post<RecruiterJob>('/recruiter/jobs/', body)
    },
    onSuccess: (j) => {
      void qc.invalidateQueries({ queryKey: ['recruiter'] })
      void qc.invalidateQueries({ queryKey: ['jobs'] })
      void qc.invalidateQueries({ queryKey: ['job', j.id] })
      toast.show(j.status === 'PUBLICADA' ? 'Vaga salva e publicada. As recomendações de candidatos serão calculadas automaticamente.' : 'Rascunho salvo.')
      navigate(`/recrutamento/vagas/${j.id}`)
    },
  })
  const e = save.error instanceof ApiError ? save.error.fieldErrors : {}
  const set = (k: keyof Form) => (ev: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: ev.target.value })
  const addSkill = (required: boolean) => {
    const n = skillName.trim()
    if (n && !skills.some((s) => s.name.toLowerCase() === n.toLowerCase())) setSkills([...skills, { name: n, is_required: required }])
    setSkillName('')
  }
  const submit = (ev: FormEvent) => { ev.preventDefault(); save.mutate(false) }

  if (id && existing.isPending) return <Skeleton className="mx-auto h-96 max-w-3xl rounded-[18px]" />
  const isPublished = existing.data?.status === 'PUBLICADA'
  return (
    <form onSubmit={submit} className="mx-auto flex max-w-3xl flex-col gap-4" noValidate>
      <h1 className="text-2xl font-bold text-ink">{id ? 'Editar vaga' : 'Nova vaga'}</h1>
      {save.error && <Alert tone="danger">{Object.keys(e).length ? 'Verifique os campos destacados.' : (save.error as Error).message}</Alert>}
      <Card className="grid gap-4 p-6 sm:grid-cols-2">
        <Input className="sm:col-span-2" label="Título da vaga" value={f.title} onChange={set('title')} error={e.title} required />
        <Select label="Área" options={CATEGORIES} placeholder="Selecione" value={f.category} onChange={set('category')} error={e.category} required />
        <Select label="Senioridade" options={SENIORITIES} placeholder="Selecione" value={f.seniority} onChange={set('seniority')} error={e.seniority} required />
        <Select label="Tipo de contratação" options={EMPLOYMENT_TYPES} placeholder="Selecione" value={f.employment_type} onChange={set('employment_type')} error={e.employment_type} required />
        <Select label="Modelo de trabalho" options={WORK_ARRANGEMENTS} placeholder="Selecione" value={f.work_arrangement} onChange={set('work_arrangement')} error={e.work_arrangement} required />
        <Input label="Cidade" value={f.city} onChange={set('city')} error={e.city} hint={f.work_arrangement === 'REMOTO' ? 'Opcional para vagas remotas.' : undefined} />
        <Select label="UF" options={BR_STATES.map((s) => ({ value: s, label: s }))} placeholder="Selecione" value={f.state} onChange={set('state')} error={e.state} />
        <Input label="Salário mínimo (R$/mês)" type="number" min={0} value={f.salary_min} onChange={set('salary_min')} error={e.salary_min} />
        <Input label="Salário máximo (R$/mês)" type="number" min={0} value={f.salary_max} onChange={set('salary_max')} error={e.salary_max} />
        <Textarea className="sm:col-span-2" label="Descrição" rows={6} maxLength={6000} value={f.description} onChange={set('description')} error={e.description} required
          hint="Apresente a vaga, o time e o contexto (mínimo de 30 caracteres)." />
        <Textarea className="sm:col-span-2" label="Responsabilidades" rows={5} maxLength={4000} value={f.responsibilities} onChange={set('responsibilities')}
          hint="Usadas no matching semântico para comparar com as atividades anteriores dos candidatos." />
      </Card>

      <Card className="flex flex-col gap-4 p-6">
        <div>
          <h2 className="text-lg font-bold text-ink">Habilidades</h2>
          <p className="text-sm text-muted">Separe o que é essencial do que é desejável — o matching pondera cada grupo de forma diferente.</p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input value={skillName} onChange={(ev) => setSkillName(ev.target.value)} maxLength={80} placeholder="Ex.: React, SQL, Power BI" aria-label="Habilidade"
            onKeyDown={(ev) => { if (ev.key === 'Enter') { ev.preventDefault(); addSkill(true) } }}
            className="h-11 flex-1 rounded-[12px] border border-line px-3.5 text-[15px] focus:border-brand focus:outline-none" />
          <Button variant="secondary" onClick={() => addSkill(true)} disabled={!skillName.trim()} icon={<Plus className="size-4" />}>Essencial</Button>
          <Button variant="outline" onClick={() => addSkill(false)} disabled={!skillName.trim()} icon={<Plus className="size-4" />}>Desejável</Button>
        </div>
        <div className="flex flex-wrap gap-2">
          {skills.map((s) => (
            <span key={s.name} className={`inline-flex items-center gap-1.5 rounded-full border py-1 pl-3 pr-1.5 text-[13px] font-medium ${s.is_required ? 'border-brand bg-brand-50 text-brand' : 'border-line text-ink-soft'}`}>
              {s.name}
              <button type="button" className="text-xs underline" onClick={() => setSkills(skills.map((x) => (x.name === s.name ? { ...x, is_required: !x.is_required } : x)))}>
                {s.is_required ? 'essencial' : 'desejável'}
              </button>
              <button type="button" aria-label={`Remover ${s.name}`} onClick={() => setSkills(skills.filter((x) => x.name !== s.name))}><X className="size-3.5" /></button>
            </span>
          ))}
          {skills.length === 0 && <p className="text-sm text-muted">Adicione ao menos uma habilidade para publicar.</p>}
        </div>
      </Card>

      <Card className="grid gap-4 p-6 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <h2 className="text-lg font-bold text-ink">Requisitos opcionais</h2>
          <p className="text-sm text-muted">Só preencha se forem relevantes. Critérios não informados não penalizam candidatos.</p>
        </div>
        <Input label="Anos mínimos de experiência" type="number" min={0} max={40} value={f.min_years_experience} onChange={set('min_years_experience')}
          hint="Vazio = padrão pela senioridade." />
        <Select label="Formação" options={EDUCATION_LEVELS} placeholder="Não exigida" value={f.required_education_level} onChange={set('required_education_level')} />
        <Input label="Área de formação" value={f.education_field} onChange={set('education_field')} placeholder="Ex.: Computação, Engenharia" />
        <div className="sm:pt-8"><Checkbox label="Formação obrigatória (e não apenas desejável)" checked={f.education_required} onChange={(ev) => setF({ ...f, education_required: ev.target.checked })} /></div>
        <div className="sm:col-span-2">
          <p className="mb-1.5 text-sm font-medium text-ink">Certificações</p>
          <div className="flex gap-2">
            <input value={certName} onChange={(ev) => setCertName(ev.target.value)} maxLength={120} placeholder="Ex.: AWS Cloud Practitioner" aria-label="Certificação"
              className="h-10 flex-1 rounded-[12px] border border-line px-3 text-sm focus:border-brand focus:outline-none" />
            <Button variant="outline" disabled={!certName.trim() || certs.length >= 10} onClick={() => { if (!certs.includes(certName.trim())) setCerts([...certs, certName.trim()]); setCertName('') }}>Adicionar</Button>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {certs.map((c) => (
              <span key={c} className="inline-flex items-center gap-1 rounded-full bg-brand-50 py-1 pl-3 pr-1.5 text-[13px] text-brand">{c}
                <button type="button" aria-label={`Remover ${c}`} onClick={() => setCerts(certs.filter((x) => x !== c))}><X className="size-3.5" /></button></span>
            ))}
          </div>
          {certs.length > 0 && <div className="mt-3"><Checkbox label="Certificações obrigatórias" checked={f.certifications_required} onChange={(ev) => setF({ ...f, certifications_required: ev.target.checked })} /></div>}
        </div>
      </Card>

      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={() => navigate(-1)}>Cancelar</Button>
        {!isPublished && <Button type="submit" variant="outline" loading={save.isPending && save.variables === false}>Salvar rascunho</Button>}
        <Button loading={save.isPending && save.variables === true} disabled={!skills.length} onClick={() => save.mutate(true)}>
          {isPublished ? 'Salvar alterações' : 'Salvar e publicar'}
        </Button>
      </div>
    </form>
  )
}
