import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Badge, Select } from '@/components/ui'
import { api } from '@/lib/api'
import { formatDate } from '@/lib/format'
import { APPLICATION_STATUS } from '@/lib/options'
import { AdminHeader, ExportButtons, Table } from './shared'

interface Row { id: number; job: string; company: string; candidate: string; status: string; status_label: string; created_at: string }

export default function AdminApplications() {
  const [status, setStatus] = useState('')
  const apps = useQuery({ queryKey: ['admin', 'applications', status], queryFn: () => api.get<Row[]>('/admin/applications/', { status }) })
  return (
    <div>
      <AdminHeader title="Candidaturas" description="Visão somente leitura — o status é gerenciado pelas empresas." actions={<ExportButtons dataset="candidaturas" />} />
      <div className="card mb-3 p-3">
        <Select aria-label="Status" className="sm:w-56" options={Object.entries(APPLICATION_STATUS).map(([value, s]) => ({ value, label: s.label }))} placeholder="Todos os status" value={status} onChange={(e) => setStatus(e.target.value)} />
      </div>
      <Table head={['Candidato', 'Vaga', 'Empresa', 'Status', 'Data']} empty={apps.data?.length === 0}>
        {apps.data?.map((a) => (
          <tr key={a.id}>
            <td className="px-4 py-3 font-medium text-ink">{a.candidate}</td>
            <td className="px-4 py-3">{a.job}</td>
            <td className="px-4 py-3 text-muted">{a.company}</td>
            <td className="px-4 py-3"><Badge tone={APPLICATION_STATUS[a.status].tone}>{a.status_label}</Badge></td>
            <td className="px-4 py-3 text-muted">{formatDate(a.created_at)}</td>
          </tr>
        ))}
      </Table>
    </div>
  )
}
