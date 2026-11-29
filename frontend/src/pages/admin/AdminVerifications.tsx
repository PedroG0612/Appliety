import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge, Tabs } from '@/components/ui'
import { api } from '@/lib/api'
import { timeAgo } from '@/lib/format'
import { VERIFICATION_STATUS } from '@/lib/options'
import { AdminHeader, ExportButtons, Table } from './shared'

interface Row {
  id: number
  company_name: string
  legal_name: string
  cnpj: string
  status: string
  status_label: string
  api_status: string
  submitted_at: string | null
  documents_count: number
  is_demo: boolean
}

const API_LABEL: Record<string, string> = { OK: 'Consultada', NOT_FOUND: 'CNPJ não encontrado', UNAVAILABLE: 'API indisponível', NOT_RUN: 'Não consultada' }

export default function AdminVerifications() {
  const [tab, setTab] = useState('queue')
  const list = useQuery({ queryKey: ['admin', 'verifications', tab], queryFn: () => api.get<Row[]>('/admin/verifications/', { status: tab }) })
  return (
    <div>
      <AdminHeader title="Verificação de empresas" description="Nenhuma empresa é aprovada automaticamente: cada decisão exige análise e motivo." actions={<ExportButtons dataset="verificacoes" />} />
      <div className="card mb-3 px-2">
        <Tabs value={tab} onChange={setTab} tabs={[
          { value: 'queue', label: 'Fila de análise' }, { value: 'APROVADA', label: 'Aprovadas' }, { value: 'REJEITADA', label: 'Rejeitadas' }, { value: '', label: 'Todas' },
        ]} />
      </div>
      <Table head={['Empresa', 'CNPJ', 'BrasilAPI', 'Documentos', 'Status', 'Enviada']} empty={list.data?.length === 0}>
        {list.data?.map((v) => (
          <tr key={v.id} className="hover:bg-canvas">
            <td className="px-4 py-3">
              <Link to={`/admin/verificacoes/${v.id}`} className="font-semibold text-brand hover:underline">{v.company_name}</Link>
              <p className="text-xs text-muted">{v.legal_name} {v.is_demo && '· demonstração'}</p>
            </td>
            <td className="px-4 py-3 font-mono text-xs">{v.cnpj}</td>
            <td className="px-4 py-3 text-xs">{API_LABEL[v.api_status]}</td>
            <td className="px-4 py-3">{v.documents_count}</td>
            <td className="px-4 py-3"><Badge tone={VERIFICATION_STATUS[v.status].tone}>{v.status_label}</Badge></td>
            <td className="px-4 py-3 text-xs text-muted">{timeAgo(v.submitted_at)}</td>
          </tr>
        ))}
      </Table>
    </div>
  )
}
