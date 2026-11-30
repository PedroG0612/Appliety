import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge, Button, Select } from '@/components/ui'
import { useToast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { formatDate } from '@/lib/format'
import { JOB_STATUS } from '@/lib/options'
import { AdminHeader, ExportButtons, Table } from './shared'

interface Row { id: number; title: string; company: string; company_id: number; status: string; status_label: string; published_at: string | null; applications: number; moderation_note: string }

export default function AdminJobs() {
  const [status, setStatus] = useState('')
  const [q, setQ] = useState('')
  const [search, setSearch] = useState('')
  const qc = useQueryClient()
  const toast = useToast()
  const jobs = useQuery({ queryKey: ['admin', 'jobs', status, search], queryFn: () => api.get<Row[]>('/admin/jobs/', { status, q: search }) })
  const act = useMutation({
    mutationFn: ({ id, action, reason }: { id: number; action: string; reason?: string }) => api.post(`/admin/jobs/${id}/${action}/`, { reason }),
    onSuccess: () => { toast.show('Vaga atualizada.'); void qc.invalidateQueries({ queryKey: ['admin'] }) },
    onError: (e) => toast.show((e as Error).message, 'error'),
  })
  return (
    <div>
      <AdminHeader title="Moderação de vagas" actions={<ExportButtons dataset="vagas" />} />
      <form className="card mb-3 flex flex-col gap-2 p-3 sm:flex-row" onSubmit={(e) => { e.preventDefault(); setSearch(q) }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Título ou empresa" aria-label="Buscar vagas" className="h-10 flex-1 rounded-[12px] border border-line px-3 text-sm" />
        <Select aria-label="Status" className="sm:w-44" options={Object.entries(JOB_STATUS).map(([value, s]) => ({ value, label: s.label }))} placeholder="Todos" value={status} onChange={(e) => setStatus(e.target.value)} />
        <Button type="submit">Buscar</Button>
      </form>
      <Table head={['Vaga', 'Status', 'Publicada', 'Candidaturas', '']} empty={jobs.data?.length === 0}>
        {jobs.data?.map((j) => (
          <tr key={j.id}>
            <td className="px-4 py-3"><Link to={`/vagas?vaga=${j.id}`} className="font-semibold text-ink hover:text-brand">{j.title}</Link><p className="text-xs text-muted">{j.company}</p>
              {j.moderation_note && <p className="text-xs text-danger">{j.moderation_note}</p>}</td>
            <td className="px-4 py-3"><Badge tone={JOB_STATUS[j.status].tone}>{j.status_label}</Badge></td>
            <td className="px-4 py-3 text-muted">{formatDate(j.published_at)}</td>
            <td className="px-4 py-3">{j.applications}</td>
            <td className="px-4 py-3 text-right">
              {j.status === 'REMOVIDA'
                ? <Button size="sm" variant="outline" onClick={() => act.mutate({ id: j.id, action: 'restore' })}>Restaurar</Button>
                : <Button size="sm" variant="ghost" className="text-danger" onClick={() => { const r = window.prompt('Motivo da remoção (enviado à empresa):'); if (r?.trim()) act.mutate({ id: j.id, action: 'remove', reason: r }) }}>Remover</Button>}
            </td>
          </tr>
        ))}
      </Table>
    </div>
  )
}
